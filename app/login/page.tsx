'use client';
import { useState } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabaseBrowser } from '@/lib/supabase/browser';

/** Entrada con enlace mágico al correo: sin contraseñas que recordar. */
export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) { setState('error'); setMsg(error.message); } else setState('sent');
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-sm font-semibold tracking-wide text-muted-foreground">FABI IMPARABLE</h1>
        <p className="mt-1 text-xl">Entra con tu correo</p>
        {state === 'sent' ? (
          <p className="mt-6 rounded-lg bg-primary/10 p-4 text-sm">
            <Mail className="mb-2 size-5 text-primary" />
            Te mandé un enlace a <strong>{email}</strong>. Ábrelo desde este dispositivo.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
            <Label htmlFor="email">Correo</Label>
            <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" disabled={state === 'sending'}>
              {state === 'sending' && <Loader2 className="animate-spin" />} Enviarme el enlace
            </Button>
            {state === 'error' && <p className="text-sm text-destructive">{msg}</p>}
          </form>
        )}
      </div>
    </main>
  );
}
