// One clinic branch, as GET /branches returns it.
export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  onlineBookingEnabled: boolean;
  // "17:00" in Manila: the clinic closes, and visits never checked in become no-shows.
  closingTime: string;
}

// The short form carried inside a user (login and GET /auth/me).
export type BranchRef = Pick<Branch, 'id' | 'code' | 'name'>;
