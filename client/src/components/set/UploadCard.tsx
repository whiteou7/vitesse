import { Text } from 'react-native'
import { theme as t } from '../../lib/theme'
import type { UploadState } from '../../services/uploads'
import { Button, Card } from '../ui'

// How the video's upload is going, with a retry once it stopped.
export const UploadCard = ({ upload, onRetry }: { upload: UploadState; onRetry: () => void }) => (
  <Card style={{ gap: 8 }}>
    <Text style={{ color: upload.state === 'failed' ? t.danger : t.text }}>
      {upload.state === 'uploading'
        ? `Uploading video ${Math.round(upload.progress * 100)}%`
        : upload.state === 'failed'
          ? `The video didn't upload. Check your connection and try again.${upload.error ? ` (${upload.error})` : ''}`
          : 'Video waiting to upload'}
    </Text>
    {upload.state !== 'uploading' && <Button title="Retry upload" variant="secondary" onPress={onRetry} />}
  </Card>
)
