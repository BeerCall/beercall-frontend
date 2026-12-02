export type InvitationCandidateReason =
    | 'self'
    | 'already_joined'
    | 'already_invited_this_window'
    | 'available';

export interface InvitationCandidate {
    user_id: number;
    username: string;
    can_invite: boolean;
    reason: InvitationCandidateReason;
    next_invitable_at: string | null;
}

export interface InvitationCandidates {
    server_now: string;
    window_index: 0 | 1;
    window_ends_at: string;
    apero_expires_at: string;
    items: InvitationCandidate[];
    next_offset: number | null;
}

export interface InvitationCreatePayload {
    recipient_id: number;
}

export interface InvitationResult {
    invitation_id: string;
    recipient_id: number;
    window_index: 0 | 1;
    created_at: string;
    apero_expires_at: string;
    created: boolean;
    status: 'queued' | 'already_requested';
}
