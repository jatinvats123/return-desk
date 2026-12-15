package com.jatinvats.returndesk

import android.content.Intent
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class WalletSessionModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "ReturnDeskWalletSession"

  @ReactMethod
  fun start(promise: Promise) { WalletSessionService.begin(reactApplicationContext, promise) }

  @ReactMethod
  fun stop(promise: Promise) {
    reactApplicationContext.stopService(Intent(reactApplicationContext, WalletSessionService::class.java))
    promise.resolve(null)
  }
}
