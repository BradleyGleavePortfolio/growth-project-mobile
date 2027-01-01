package expo.modules.storeage

import android.app.Activity
import com.google.android.gms.tasks.Task
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import com.google.android.play.agesignals.model.ApplicableAgeFeature
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Google Play's age range for this account, only where Google says that a law makes the store share it.
 * Nothing runs until the app calls requestAge. What the two numbers mean is decided in src/lib/storeAge.ts.
 */
class StoreAgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StoreAge")

    AsyncFunction("requestAge") Coroutine { ->
      withContext(Dispatchers.Main) { requestAge(appContext.throwingActivity) }
    }
  }

  /** null: no law applies, or the age is not shared or not verified yet. Both numbers belong to the range. */
  private suspend fun requestAge(activity: Activity): Map<String, Int?>? {
    val store = AgeSignalsManagerFactory.create(activity.applicationContext)
    val law = store.getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build()).answer()
    if (!law.features().contains(ApplicableAgeFeature.MANDATORY_SHARING)) return null
    val access = store.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build()).answer()
    if (access.ageSignalsStatus() != AgeSignalsStatus.SHARED) return null
    val age = store.checkAgeSignals(AgeSignalsRequest.builder().build()).answer()
    return mapOf("lower" to age.ageLower(), "upper" to age.ageUpper())
  }

  private suspend fun <T> Task<T>.answer(): T = suspendCoroutine { waiting ->
    addOnSuccessListener { waiting.resume(it) }
    addOnFailureListener { waiting.resumeWithException(it) }
    addOnCanceledListener { waiting.resumeWithException(IllegalStateException("Google Play gave no answer")) }
  }
}
