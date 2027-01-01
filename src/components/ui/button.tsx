import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] border text-[15px] font-medium whitespace-nowrap transition-[transform,background-color] duration-100 active:scale-96 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'border-primary bg-primary text-primary-foreground',
        outline: 'bg-card text-foreground hover:bg-background',
        highlight: 'border-highlight bg-highlight text-stage',
        ghost: 'border-transparent bg-transparent',
        inverse: 'border-current bg-transparent text-inherit',
      },
      size: { default: 'h-10 px-4 max-lg:h-11', icon: 'size-10 max-lg:size-11' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export function Button({
  className, variant, size, asChild = false, ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" type={asChild ? undefined : 'button'} className={cn(buttonVariants({ variant, size, className }))} {...props} />
}
