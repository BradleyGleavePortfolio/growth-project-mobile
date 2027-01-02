package com.growthproject.faultswitch

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.facebook.react.ReactApplication

/** Throwaway, never merged. Throws on one of React Native's own threads, as a broken view or module would. */
class FaultSwitch : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val where = intent.getStringExtra("where") ?: "ui"
    val engine = (context.applicationContext as ReactApplication).reactHost?.currentReactContext
    Log.w("FaultSwitch", "throws on $where, engine ${if (engine == null) "gone" else "there"}")
    val fault = Runnable { throw IllegalStateException("made-up fault on the $where thread") }
    when (where) {
      "js" -> engine?.runOnJSQueueThread(fault)
      "native" -> engine?.runOnNativeModulesQueueThread(fault)
      else -> engine?.runOnUiQueueThread(fault)
    }
  }
}
