import { cn } from '../../lib/utils'

export function Input({ className, error, ...props }) {
  return (
    <input
      className={cn(
        'flex h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70',
        error ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-300',
        className
      )}
      {...props}
    />
  )
}

export function Select({ className, error, children, ...props }) {
  return (
    <select
      className={cn(
        'flex h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100',
        error ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-300',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}

export function Textarea({ className, error, ...props }) {
  return (
    <textarea
      className={cn(
        'flex min-h-[84px] w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100',
        error ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-300',
        className
      )}
      {...props}
    />
  )
}

export function Label({ className, required, children, ...props }) {
  return (
    <label
      className={cn('block text-xs font-medium text-slate-700 mb-1.5', className)}
      {...props}
    >
      {children}
      {required && <span className="ml-1 text-red-600">*</span>}
    </label>
  )
}

export function FieldError({ message }) {
  if (!message) return null
  return <p className="mt-1 text-xs font-medium text-red-600">{message}</p>
}
