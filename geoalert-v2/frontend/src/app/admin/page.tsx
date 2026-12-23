import { redirect } from 'next/navigation';

// "Admin" was only ever the public status dashboard — it now lives at /status.
export default function AdminRedirect(): never {
  redirect('/status');
}
