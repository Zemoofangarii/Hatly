'use client';
import { useParams } from 'next/navigation';
import ActiveOrder from '@/components/courier/ActiveOrder';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  return <ActiveOrder id={id} />;
}
