package com.growthproject.enginerestart

import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler

/** Expo's autolinking finds this class by its name and import; nothing else has to register it. */
class EngineRestartPackage : Package {
  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> =
    listOf(EngineRestartHandler(context.applicationContext))
}
