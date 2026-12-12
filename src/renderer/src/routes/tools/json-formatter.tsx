import { createFileRoute } from '@tanstack/react-router'
import { Braces } from 'lucide-react'
import { ToolPlaceholder } from '@renderer/components/ToolPlaceholder'

const TOOL_DESCRIPTION = 'Format, validate, and minify JSON payloads with instant syntax checking.'

export const Route = createFileRoute('/tools/json-formatter')({
  staticData: {
    nav: {
      label: 'JSON Formatter',
      icon: Braces,
      category: 'data',
      order: 1,
      description: TOOL_DESCRIPTION
    }
  },
  component: JsonFormatterRoute
})

function JsonFormatterRoute(): React.JSX.Element {
  return <ToolPlaceholder title="JSON Formatter" description={TOOL_DESCRIPTION} icon={Braces} />
}
