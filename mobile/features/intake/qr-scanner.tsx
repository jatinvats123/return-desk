import { CameraView, useCameraPermissions } from 'expo-camera'
import { Camera, ScanLine, Settings } from 'lucide-react-native'
import { useEffect, useMemo } from 'react'
import { ActivityIndicator, Linking, View } from 'react-native'
import { Body, Button, Notice } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { createScanGate } from './scan-gate'

/**
 * Local QR reader. Decoding happens on the device; scanned text is handed to `onScan` once per value (repeats are
 * suppressed) and is never opened or followed. While `paused`, the camera is unmounted.
 */
export function QrScanner({
  onScan,
  paused = false,
  purpose = 'The camera is used only to read the QR tag on the power bank. Nothing is recorded.',
}: {
  onScan: (text: string) => void
  paused?: boolean
  purpose?: string
}) {
  const [permission, requestPermission] = useCameraPermissions()
  const { colors, radius, space } = useTheme()
  const gate = useMemo(() => createScanGate(), [])

  useEffect(() => {
    if (paused) gate.lock()
    else gate.unlock()
  }, [gate, paused])

  if (!permission) {
    return (
      <View testID="scanner-checking" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <ActivityIndicator color={colors.muted} />
        <Body muted>Checking camera permission…</Body>
      </View>
    )
  }

  if (!permission.granted) {
    return permission.canAskAgain ? (
      <View
        testID="scanner-ask"
        style={{
          gap: space.m,
          padding: space.l,
          alignItems: 'center',
          borderRadius: radius.l,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: colors.control,
          backgroundColor: colors.surface,
        }}
      >
        <ScanLine size={36} color={colors.accent} strokeWidth={1.6} />
        <Body muted center>
          {purpose}
        </Body>
        <Button
          testID="scanner-allow"
          title="Allow camera"
          icon={Camera}
          fill
          onPress={() => void requestPermission()}
        />
      </View>
    ) : (
      <View testID="scanner-denied" style={{ gap: space.s }}>
        <Notice tone="warn" title="Camera access is off">
          Type or paste the code instead, or allow the camera in Settings.
        </Notice>
        <Button
          testID="scanner-settings"
          title="Open Settings"
          variant="secondary"
          size="md"
          icon={Settings}
          onPress={() => void Linking.openSettings().catch(() => undefined)}
        />
      </View>
    )
  }

  if (paused) return null

  return (
    <View
      testID="scanner-camera"
      style={{
        aspectRatio: 1,
        width: '100%',
        maxHeight: 320,
        alignSelf: 'center',
        borderRadius: radius.l,
        overflow: 'hidden',
      }}
    >
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (typeof data === 'string' && gate.accept(data)) onScan(data)
        }}
      />
    </View>
  )
}
