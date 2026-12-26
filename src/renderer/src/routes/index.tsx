import { Link, createFileRoute } from '@tanstack/react-router'
import { Home } from 'lucide-react'
import toolJsonFormatterImg from '@renderer/assets/images/tool_json_formatter.jpg'
import toolBase64EncoderImg from '@renderer/assets/images/tool_base64_encoder.jpg'
import toolRegexTesterImg from '@renderer/assets/images/tool_regex_tester.jpg'
import toolJwtDecoderImg from '@renderer/assets/images/tool_jwt_decoder.jpg'
import toolPasswordGeneratorImg from '@renderer/assets/images/tool_password_generator.jpg'
import toolHashGeneratorImg from '@renderer/assets/images/tool_hash_generator.jpg'
import toolColorConverterImg from '@renderer/assets/images/tool_color_converter.jpg'
import toolDateTimeImg from '@renderer/assets/images/tool_date_time.jpg'
import toolTextCodecImg from '@renderer/assets/images/tool_text_codec.jpg'

interface ToolCatalogItem {
  to:
    | '/tools/json-formatter'
    | '/tools/base64-encoder'
    | '/tools/regex-tester'
    | '/tools/jwt-decoder'
    | '/tools/password-generator'
    | '/tools/hash-generator'
    | '/tools/color-converter'
    | '/tools/date-time'
    | '/tools/codec'
  title: string
  description: string
  image: string
  alt: string
}

const TOOL_CATALOG: readonly ToolCatalogItem[] = [
  {
    to: '/tools/json-formatter',
    title: 'JSON Formatter',
    description: 'Format, validate, and minify JSON payloads with instant syntax checking.',
    image: toolJsonFormatterImg,
    alt: 'JSON Formatter illustration'
  },
  {
    to: '/tools/base64-encoder',
    title: 'Base64 Encoder',
    description: 'Encode and decode plain text or binary snippets into Base64 strings.',
    image: toolBase64EncoderImg,
    alt: 'Base64 Encoder illustration'
  },
  {
    to: '/tools/regex-tester',
    title: 'Regex Debugger',
    description: 'Inspect matches, step through backtracking, and visualize railroad diagrams.',
    image: toolRegexTesterImg,
    alt: 'Regex Debugger illustration'
  },
  {
    to: '/tools/jwt-decoder',
    title: 'JWT Decoder',
    description: 'Inspect JSON Web Token headers, claims, and expiration timestamps offline.',
    image: toolJwtDecoderImg,
    alt: 'JWT Decoder illustration'
  },
  {
    to: '/tools/password-generator',
    title: 'Password Generator',
    description: 'Generate CSPRNG passwords, Diceware passphrases, and analyze password strength.',
    image: toolPasswordGeneratorImg,
    alt: 'Password Generator illustration'
  },
  {
    to: '/tools/hash-generator',
    title: 'Hash Generator',
    description: 'Compute cryptographic hashes, checksums, XOFs, and KDFs across 54 algorithms.',
    image: toolHashGeneratorImg,
    alt: 'Hash Generator illustration'
  },
  {
    to: '/tools/color-converter',
    title: 'Color Converter',
    description:
      'Convert any CSS, design, print, or mobile color notation with live channel sliders and WCAG contrast checks.',
    image: toolColorConverterImg,
    alt: 'Color Converter illustration'
  },
  {
    to: '/tools/date-time',
    title: 'Date & Time',
    description:
      'Convert timestamps across 22 standard, epoch, and system formats, calculate durations, and compare global timezones.',
    image: toolDateTimeImg,
    alt: 'Date & Time illustration'
  },
  {
    to: '/tools/codec',
    title: 'Text Codec',
    description:
      'Convert text bidirectionally across 29 encoding, cipher, base, and Unicode methods.',
    image: toolTextCodecImg,
    alt: 'Text Codec illustration'
  }
]

export const Route = createFileRoute('/')({
  staticData: {
    nav: {
      label: 'Home',
      icon: Home,
      order: 1,
      description: 'Overview and all tools'
    }
  },
  component: HomeRoute
})

function HomeRoute(): React.JSX.Element {
  return (
    <section className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Home</h2>
          <p className="text-sm text-muted-foreground">
            All local developer utilities in one workspace.
          </p>
        </div>
        <span className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground">
          {TOOL_CATALOG.length} Tools Ready
        </span>
      </div>

      <div className="tools-grid">
        {TOOL_CATALOG.map((tool) => (
          <Link key={tool.to} to={tool.to} className="tool-card">
            <div className="tool-card-media">
              <img src={tool.image} alt={tool.alt} className="tool-card-img" />
            </div>
            <div className="p-4">
              <h3 className="text-sm font-semibold tracking-tight text-card-foreground">
                {tool.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {tool.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}
