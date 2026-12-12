import { createFileRoute } from '@tanstack/react-router'
import { Copy } from 'lucide-react'
import { ToolPlaceholder } from '@renderer/components/ToolPlaceholder'

const TOOL_DESCRIPTION = 'Encode and decode plain text or binary snippets into Base64 strings.'

export const Route = createFileRoute('/tools/base64-encoder')({
  staticData: {
    nav: {
      label: 'Base64 Encoder',
      icon: Copy,
      category: 'data',
      order: 2,
      description: TOOL_DESCRIPTION
    }
  },
  component: Base64EncoderRoute
})

function Base64EncoderRoute(): React.JSX.Element {
  return <ToolPlaceholder title="Base64 Encoder" description={TOOL_DESCRIPTION} icon={Copy} />
}
