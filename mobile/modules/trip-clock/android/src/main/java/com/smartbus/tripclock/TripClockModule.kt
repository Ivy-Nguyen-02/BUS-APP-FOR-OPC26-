package com.smartbus.tripclock

import android.content.Context
import android.os.PowerManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** No trip lasts longer; should the app forget to stop, the phone may sleep after this. */
private const val LONGEST_MS = 4 * 60 * 60 * 1000L

/**
 * Keeps the timers of the app going while the screen is off, during a trip. React Native stops them as soon as the app is
 * not on screen, unless a headless task runs. The task itself is empty and ended from src/lib/trip-service.ts, which also
 * has expo-location show the notification that lets Android keep the app and its position.
 */
class TripClockModule : Module() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun definition() = ModuleDefinition {
    Name("TripClock")

    AsyncFunction("start") {
      val context = appContext.reactContext as? ReactContext ?: return@AsyncFunction null
      if (wakeLock?.isHeld != true) {
        wakeLock = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
          .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SmartBus:trip")
          .apply { setReferenceCounted(false); acquire(LONGEST_MS) }
      }
      HeadlessJsTaskContext.getInstance(context).startTask(HeadlessJsTaskConfig("TripClock", Arguments.createMap(), 0, true))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") { release() }.runOnQueue(Queues.MAIN)

    OnDestroy { release() }
  }

  private fun release() {
    wakeLock?.takeIf { it.isHeld }?.release()
    wakeLock = null
  }
}
