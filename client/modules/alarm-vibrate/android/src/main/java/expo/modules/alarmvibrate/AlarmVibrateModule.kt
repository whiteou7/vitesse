package expo.modules.alarmvibrate

import android.content.Context
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Vibrates and rings as an alarm, so the phone's alarm settings apply. React Native's Vibration falls under
// media vibration, which many phones have off, and the notification sound is muted on vibrate.
class AlarmVibrateModule : Module() {
  private var tone: Ringtone? = null

  override fun definition() = ModuleDefinition {
    Name("AlarmVibrate")

    // The phone's notification sound, played once on the alarm stream.
    Function("ring") { ring() }

    Function("stopRing") {
      tone?.stop()
      tone = null
    }

    Function("vibrate") { pattern: List<Double> ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function
      val ctx = appContext.reactContext ?: return@Function
      val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      } else {
        @Suppress("DEPRECATION") ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      val effect = VibrationEffect.createWaveform(pattern.map { it.toLong() }.toLongArray(), -1)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
      } else {
        @Suppress("DEPRECATION") v.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
      }
    }
  }

  private fun ring() {
    val ctx = appContext.reactContext ?: return
    tone?.stop()
    tone = RingtoneManager.getRingtone(ctx, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))?.apply {
      audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
      play()
    }
  }
}
