export type UserRole = 'Super Admin' | 'Admin' | 'Operator' | 'Viewer';

export interface UserDriveFolderSlot {
  slotNumber: 1 | 2;
  folderInput: string;
  folderId: string;
  folderName: string;
  resourceKey?: string;
}

export interface AppUser {
  id: string;
  username: string;
  name: string;
  email: string;
  unit: string;
  role: UserRole;
  password?: string;
  isActive: boolean;
  driveFolderInput: string;
  driveFolderId: string;
  driveFolderName: string;
  driveResourceKey?: string;
  driveFolderInput2: string;
  driveFolderId2: string;
  driveFolderName2: string;
  driveResourceKey2?: string;
  autoRefreshSeconds: number;
  storageLimitGb: number;
  useDriveQuota: boolean;
  createdAt: string;
}

export interface CreateUserInput {
  username: string;
  name: string;
  email: string;
  unit: string;
  role: UserRole;
  password: string;
  isActive: boolean;
  driveFolderInput: string;
  driveFolderName?: string;
  driveFolderInput2?: string;
  driveFolderName2?: string;
  autoRefreshSeconds: number;
  storageLimitGb: number;
  useDriveQuota: boolean;
}

export interface UpdateUserInput {
  username: string;
  name: string;
  email: string;
  unit: string;
  role: UserRole;
  password?: string;
  isActive: boolean;
  driveFolderInput: string;
  driveFolderName?: string;
  driveFolderInput2?: string;
  driveFolderName2?: string;
  autoRefreshSeconds: number;
  storageLimitGb: number;
  useDriveQuota: boolean;
}
