type Role = 'student' | 'mentor' | 'staff';
export type ProjectStatus = 'ongoing' | 'finished' | 'paused';
type LessonType = 'worked' | 'pitfall' | 'next_team';
export interface User { id: string; name: string; role: Role; headline: string; tags: string[]; expertise?: import('./p5-types').Expertise[] }
export interface ProjectReflection { progress: string; outcomes: string[]; problems: { title: string; assumed: string; happened: string; changed: string }[]; nextTeam: string; whyPaused: string; ifAgain: string[]; reusable: { label: string; url: string | null }[] }
export interface Project { introduction?: import('./p5-types').P5PublishedIntroduction | null; id: string; ownerId: string; title: string; summary: string; courseOrClub: string; term: string; tags: string[]; demoUrl: string | null; codeUrl: string | null; status: ProjectStatus; reflection: ProjectReflection | null; createdAt: string; updatedAt: string }
interface Artifact { label: string; url: string }
export interface Lesson { id: string; projectId: string; authorId: string; type: LessonType; title: string; assumed: string; happened: string; change: string; conditions: string; artifacts: Artifact[]; createdAt: string; updatedAt: string }
