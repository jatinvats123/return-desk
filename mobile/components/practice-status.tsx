import { Globe } from 'lucide-react-native'
import { View } from 'react-native'
import { Badge } from '@/components/ui'

/**
 * The network chip. The pilot contract requires the network and the practice status on every screen, and it must be
 * in view wherever a user is about to sign.
 */
export function PracticeStatus({ compact = false }: { compact?: boolean }) {
  return (
    <View
      testID="practice-status"
      accessible
      accessibilityLabel="Solana devnet. Practice mode with valueless test tokens."
    >
      <Badge tone="practice" icon={Globe}>
        {compact ? 'Devnet' : 'Devnet · test tokens'}
      </Badge>
    </View>
  )
}
