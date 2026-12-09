import * as React from 'react';
import { cn } from '@/lib/utils';

/** Select nativo con estilo shadcn: mejor en móvil y accesible sin JS extra. */
function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        'h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
