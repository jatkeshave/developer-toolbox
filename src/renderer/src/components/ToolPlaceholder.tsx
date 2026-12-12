import type { ComponentType } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { Badge } from '@renderer/shadcn/ui/badge'
import { buttonVariants } from '@renderer/shadcn/ui/button'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@renderer/shadcn/ui/card'
import { cn } from '@renderer/shadcn/lib/utils'

interface ToolPlaceholderProps {
  title: string
  description: string
  icon: ComponentType<{ className?: string }>
}

export function ToolPlaceholder({
  title,
  description,
  icon: Icon
}: ToolPlaceholderProps): React.JSX.Element {
  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Icon className="h-5 w-5 text-primary" />
              <CardTitle>{title}</CardTitle>
            </div>
            <Badge variant="secondary">Coming Soon</Badge>
          </div>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Link to="/" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </CardFooter>
      </Card>
    </section>
  )
}
