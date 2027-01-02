package com.growthproject.enginerestart

import android.app.ActivityManager
import android.app.ActivityManager.RunningAppProcessInfo
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.util.Log
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.ReactMarker
import com.facebook.react.bridge.ReactMarkerConstants
import expo.modules.core.interfaces.ReactNativeHostHandler
import io.sentry.Sentry
import io.sentry.SentryLevel
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Starts the app again when React Native's engine ends after a fault.
 *
 * Why: in a store build every native fault, and every JavaScript error nothing caught, ends in React Native's
 * ReactHostImpl.handleHostException. It tells Expo's host handlers, on the thread that failed, and then takes the engine
 * and every page down. None of the handlers ended the app, so an empty page stayed until the person closed the app, and
 * no crash was reported.
 *
 * What happens here, before anything is taken down:
 *   1. The fault goes to Sentry, with the options the app already set (plugins/withSentryNativeInit.js, src/services/sentry.ts).
 *   2. On screen, the phone is asked for a fresh start of the app; behind another app or a dark screen it is not.
 *   3. The process ends, and the old engine with it. The new process is an ordinary cold start: nothing is carried over.
 * A second fault within a minute starts nothing: it is handed to Android as the crash it is.
 *
 * Not here: a development build (it has its red page and never asks the handlers), and the time up to ten seconds after
 * the first page, when expo-updates answers a fault itself (its ErrorRecovery).
 */
internal class EngineRestartHandler(private val context: Context) : ReactNativeHostHandler {
  private val main = Handler(Looper.getMainLooper())
  private val ending = AtomicBoolean(false)
  private val engines = AtomicInteger(0)

  @Volatile private var firstPageAt = 0L

  private val firstPage = object : ReactMarker.MarkerListener {
    override fun logMarker(name: ReactMarkerConstants, tag: String?, instanceKey: Int) {
      if (name != ReactMarkerConstants.CONTENT_APPEARED) return
      firstPageAt = SystemClock.elapsedRealtime()
      ReactMarker.removeListener(this)
    }
  }

  override fun onWillCreateReactInstance(useDeveloperSupport: Boolean) {
    if (!useDeveloperSupport) ReactMarker.addListener(firstPage)
  }

  override fun onDidCreateReactInstance(useDeveloperSupport: Boolean, reactContext: ReactContext?) {
    engines.incrementAndGet()
  }

  override fun onReactInstanceException(useDeveloperSupport: Boolean, exception: Exception) {
    if (useDeveloperSupport) return
    if (!updatesAnswers()) return end(exception)
    // expo-updates loads a mended update or crashes the app. Only if neither came does this step in.
    val engine = engines.get()
    main.postDelayed({ if (engines.get() == engine) end(exception) }, UPDATES_TAKES_MS)
  }

  private fun end(fault: Exception) {
    if (!ending.compareAndSet(false, true)) return
    Log.e(TAG, "React Native's engine ended after a fault", fault)
    if (!mayStartAgain()) return crash(fault)
    report(fault)
    // From the main thread, which then cannot answer the phone in between: the fresh start must not land in this process.
    if (Looper.myLooper() == Looper.getMainLooper()) return leave()
    main.postAtFrontOfQueue(::leave)
    SystemClock.sleep(MAIN_THREAD_MS) // the process ends in here, before React Native takes the page down
    leave()
  }

  private fun leave() {
    try {
      if (isOnScreen()) startAgain()
    } catch (e: RuntimeException) {
      Log.w(TAG, "The phone did not start the app again", e)
    }
    Process.killProcess(Process.myPid())
  }

  /** The app's first page, as from its icon, with every older page of it closed. */
  private fun startAgain() {
    val icon = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return
    context.startActivity(Intent.makeRestartActivityTask(icon))
  }

  private fun isOnScreen(): Boolean {
    val me = RunningAppProcessInfo().also(ActivityManager::getMyMemoryState)
    return me.importance == RunningAppProcessInfo.IMPORTANCE_FOREGROUND || me.importance == RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  /** False on the second fault within a minute, and when the time of this one could not be kept: then nothing would stop a loop. */
  private fun mayStartAgain(): Boolean {
    val kept = context.getSharedPreferences(TAG, Context.MODE_PRIVATE)
    val now = SystemClock.elapsedRealtime() // counts from the phone's own start, so a clock that is set changes nothing
    val before = kept.getLong(LAST_FAULT, -1)
    return kept.edit().putLong(LAST_FAULT, now).commit() && (before < 0 || before > now || now - before >= AGAIN_MS)
  }

  /** Kept on the phone first, then sent: what this short wait does not send leaves with the next start. */
  private fun report(fault: Exception) {
    try {
      Sentry.captureException(fault) { scope ->
        scope.level = SentryLevel.FATAL
        scope.setTag("engine_restart", "true")
      }
      Sentry.flush(REPORT_MS)
    } catch (e: Exception) {
      Log.w(TAG, "The fault was not reported", e)
    }
  }

  /** Android's own way: Sentry and Google Play see a crash, and the phone closes the app. */
  private fun crash(fault: Exception) {
    Thread.getDefaultUncaughtExceptionHandler()?.uncaughtException(Thread.currentThread(), fault)
    Process.killProcess(Process.myPid())
  }

  private fun updatesAnswers(): Boolean =
    updatesOn && (firstPageAt == 0L || SystemClock.elapsedRealtime() - firstPageAt < UPDATES_WATCHES_MS)

  /** The switch expo-updates reads itself. */
  private val updatesOn: Boolean by lazy {
    val app = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    app.metaData?.getBoolean("expo.modules.updates.ENABLED", true) ?: true
  }

  private companion object {
    const val TAG = "EngineRestart"
    const val LAST_FAULT = "last_fault"
    const val AGAIN_MS = 60_000L
    const val REPORT_MS = 700L
    const val MAIN_THREAD_MS = 1_500L
    const val UPDATES_WATCHES_MS = 10_500L // its ten seconds, and a little, so that no fault falls between the two
    const val UPDATES_TAKES_MS = 8_000L // it waits up to five seconds for an update
  }
}
