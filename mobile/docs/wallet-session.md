# Android wallet session

The USB-connected Motorola phone repeatedly recorded `LOW_MEMORY` process exits when Return Desk opened Solflare. The app restored its saved return attempt after restarting, but the wallet session had already been interrupted. A fresh connection alone did not fix the handoff.

The `with-wallet-session` Expo config plugin registers a non-exported native service and React Native module. Before a user-initiated wallet call, the provider waits for the service to enter the foreground. Android displays a wallet-confirmation notification while the request is open. The provider stops the service after success or failure. Cleanup errors preserve the wallet result.

The service receives no private keys, payloads, amounts or recipients. It holds the app process at foreground-service priority during the handoff. It stops itself after 150 seconds and also implements Android's timeout callbacks. It is non-sticky and cannot be started by another app.

Android 14 and later use the `shortService` type. Earlier supported Android versions use the normal foreground-service API. The build adds only the base `FOREGROUND_SERVICE` permission. See [Android's short-service documentation](https://developer.android.com/develop/background-work/services/fgs/service-types#short-service).

The existing pending-return reconciliation remains in place. An older attempt must be reconciled before a retry. APK updates preserve the saved attempt and connected account.

Device acceptance checks whether the same app process survives the wallet handoff, the notification disappears afterward, and the final refund is independently verified on devnet. JavaScript lifecycle tests cover successful completion, wallet refusal, failed startup and failed native cleanup.

## Current device result

The signed ARM64 update was installed in place on the Motorola phone on 15 December 2026. The worker connection and pending return were preserved. The next wallet handoff still ended in a `LOW_MEMORY` process exit, with process importance 125. This indicates the foreground priority was applied, but it did not prevent eviction on this device. The wallet issue remains unresolved and no successful refund is claimed. The full mobile suite passed with 567 tests and four opt-in tests skipped.
