import { ReactElement } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogClose,
  DialogTitle,
  DialogDescription
} from '@renderer/shadcn/ui/dialog'
import { Button } from '@renderer/shadcn/ui/button'

interface AboutPopupProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  width?: number
  height?: number
}

function AboutPopup(props: AboutPopupProps): ReactElement {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Developer Toolbox</DialogTitle>
          <DialogDescription>
            Originated from the need of tool that can help developer in their daily tasks. I was
            depending on lots of various tools but somewhere they feelt disjoined and I wanted to
            have one place to have all the tools.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button>Close</Button>} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export { AboutPopup, type AboutPopupProps }
