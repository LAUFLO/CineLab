import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from './cn'

export interface SliderProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {}

export const Slider = forwardRef<HTMLInputElement, SliderProps>(
  function Slider({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        type="range"
        className={cn('w-full accent-accent', className)}
        {...props}
      />
    )
  }
)
