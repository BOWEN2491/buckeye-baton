import type { Project, User } from './types';
import type { P5PublishedIntroduction } from './p5-types';

// P2 contract (docs/P2_CONTRACT.md). Dates are ISO UTC strings.
export interface BrowseProject extends Project { introduction: P5PublishedIntroduction | null }
interface MentorWorkload { mentor: User; awaitingReply: number }
export interface MentorWorkloadResult { items: MentorWorkload[]; asOf: string }
