export type SocialLink = {
  label: string;
  href: string;
};

export type Pillar = {
  title: string;
  summary: string;
};

export type Profile = {
  name: string;
  headline: string;
  tagline: string;
  email: string;
  availability: string;
  socials: SocialLink[];
  pillars: Pillar[];
  education: {
    credential: string;
    school: string;
    year: string;
  };
  volunteering: string[];
};

export type ProjectCategory = 'AWS' | 'Cloud Security' | 'DevOps';

export type Project = {
  title: string;
  badge: string;
  category: ProjectCategory;
  featured: boolean;
  summary: string;
  tech: string[];
  liveUrl: string;
  githubUrl: string;
  articleUrl: string;
  youtubeId: string;
};

export type ExperienceItem = {
  role: string;
  org: string;
  start: string;
  end: string;
  points: string[];
};

export type Certification = {
  name: string;
  issuer: string;
  status: 'active' | 'prior' | string;
  issued: string;
  verifyUrl: string;
};

export type Writing = {
  title: string;
  description: string;
  pubDate: string;
  href: string;
  external: boolean;
  source: string;
  tags: string[];
};
