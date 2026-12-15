// MOCK: expo-camera. No camera or decoder runs; tests push QR text through `camera.scan` and pick the permission state.
import { vi } from 'vitest'

export type MockPermission = { granted: boolean; canAskAgain: boolean; status: string } | null

export const camera = {
  permission: { granted: true, canAskAgain: true, status: 'granted' } as MockPermission,
  request: vi.fn(async () => camera.permission),
  onScan: null as null | ((event: { data: string; type: string }) => void),
  scan(data: string) {
    if (!camera.onScan) throw new Error('Camera is not mounted')
    camera.onScan({ data, type: 'qr' })
  },
  reset() {
    camera.permission = { granted: true, canAskAgain: true, status: 'granted' }
    camera.request.mockClear()
    camera.onScan = null
  },
}

export function cameraModule() {
  return {
    useCameraPermissions: () => [camera.permission, camera.request, camera.request],
    CameraView: (props: { onBarcodeScanned?: (event: { data: string; type: string }) => void }) => {
      camera.onScan = props.onBarcodeScanned ?? null
      return null
    },
  }
}
