import type { Branch } from '@/types/clinic';

// Same codes and names as the backend seed (the ids here are fake). Address and phone stay
// empty until the clinic supplies them.
export const PASAY: Branch = {
  id: 'b-pasay',
  code: 'PASAY',
  name: 'MRB Optical Clinic Pasay',
  address: null,
  phone: null,
  onlineBookingEnabled: true,
  // The doctors' evening hours end at 6:30 PM.
  closingTime: '18:30',
};

export const TAGUIG: Branch = {
  id: 'b-taguig',
  code: 'TAGUIG',
  name: 'MRB Optical Clinic Taguig',
  address: null,
  phone: null,
  onlineBookingEnabled: true,
  closingTime: '17:00',
};

// Sorted by name, like GET /branches on the real server.
export const branches: Branch[] = [PASAY, TAGUIG].sort((a, b) => a.name.localeCompare(b.name));
