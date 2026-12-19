import { apiClient } from '../../api/axios';

export async function fetchFeeReceipts() {
  const { data } = await apiClient.get('/admin/admissions-hub/fee-receipts');
  return Array.isArray(data) ? data : [];
}

export async function saveFeeReceipt(receipt: Record<string, unknown>) {
  const { data } = await apiClient.post('/admin/admissions-hub/fee-receipts', receipt);
  return { data, error: null };
}

export async function deleteFeeReceipt(id: number | string) {
  await apiClient.delete(`/admin/admissions-hub/fee-receipts/${id}`);
  return { error: null };
}
