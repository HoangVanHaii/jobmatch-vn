export interface User {
    id: string;
    email: string;
    role: 'candidate' | 'employer' | 'admin';
    status: 'pending' | 'active' | 'suspended' | 'banned' | 'deleted';
    fullName?: string | null;
    avatarUrl?: string;
    phone?: string | null;
    emailVerifiedAt?: Date | null;
    lastLoginAt?: Date | null;
    hasPassword?: boolean;
    linkedProviders?: {
        provider: 'google' | 'facebook' | 'github';
        providerEmail: string | null;
    }[];
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date;
    metadata?: Record<string, unknown>;
}
export interface Profile {
    id?: string;
    email: string;
    fullName?: string;
    avatarUrl?: string;
    phone?: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date;
    location?: {
        city?: string;
        district?: string;
        lat?: number;
        lng?: number;
    };
    social?: {
        linkedin?: string;
        github?: string;
        portfolio?: string;
    };
    preferences?: Record<string, unknown>;  
}