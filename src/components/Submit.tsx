'use client';
import { useFormStatus } from 'react-dom';

/** Submit button that shows a pending state while its server action runs. */
export default function Submit({ children, className = 'btn-primary', pendingText = 'Working…', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return <button {...rest} className={className} disabled={pending || rest.disabled}>{pending ? pendingText : children}</button>;
}
