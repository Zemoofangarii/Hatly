'use client';
// Push-notification landing: routes to the right app for this user's role.
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useProfile } from '@/lib/hooks';
import { Spinner } from '@/components/ui';

export default function Go() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const { profile } = useProfile();
  useEffect(() => { if (!profile) return; router.replace(profile.role === 'admin' ? `/admin/orders/${id}` : profile.role === 'courier' ? `/d/order/${id}` : `/c/order/${id}`); }, [profile, id, router]);
  return <Spinner />;
}
