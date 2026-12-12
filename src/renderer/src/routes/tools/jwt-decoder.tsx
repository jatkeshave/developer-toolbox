import { createFileRoute } from '@tanstack/react-router'
import { Key } from 'lucide-react'
import { ToolPlaceholder } from '@renderer/components/ToolPlaceholder'

const TOOL_DESCRIPTION =
  'Inspect JSON Web Token headers, claims, and expiration timestamps offline.'

export const Route = createFileRoute('/tools/jwt-decoder')({
  staticData: {
    nav: {
      label: 'JWT Decoder',
      icon: Key,
      category: 'security',
      order: 4,
      description: TOOL_DESCRIPTION
    }
  },
  component: JwtDecoderRoute
})

function JwtDecoderRoute(): React.JSX.Element {
  return <ToolPlaceholder title="JWT Decoder" description={TOOL_DESCRIPTION} icon={Key} />
}
