/**
 * NRT invoice access is a single allow-list doc shared by the sidebar,
 * the NRT page APIs, and the admin assignment modal on Pending Invoices.
 */
export const NRT_ACCESS_COLLECTION = 'nrt_access';
export const NRT_ACCESS_DOC = 'default';

export async function getNrtAllowedUserIds(): Promise<string[]> {
  const { adminDb } = await import('@/lib/firebase-admin');
  const doc = await adminDb.collection(NRT_ACCESS_COLLECTION).doc(NRT_ACCESS_DOC).get();
  const ids = doc.data()?.allowedUserIds;
  return Array.isArray(ids) ? ids : [];
}

export async function canAccessNrt(uid: string, role: string): Promise<boolean> {
  if (role === 'admin') return true;
  const allowed = await getNrtAllowedUserIds();
  return allowed.includes(uid);
}
