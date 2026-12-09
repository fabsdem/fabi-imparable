'use client';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      toastOptions={{ classNames: { toast: '!bg-card !border-border !text-foreground' } }}
      {...props}
    />
  );
}

export { Toaster };
