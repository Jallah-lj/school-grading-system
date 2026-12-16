import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter, authLimiter } from './middleware/rateLimit';
import { academicYearsRouter } from './routes/academicYears';
import { adminRouter } from './routes/admin';
import { analyticsRouter } from './routes/analytics';
import { announcementsRouter } from './routes/announcements';
import { authRouter } from './routes/auth';
import { classesRouter } from './routes/classes';
import { docsRouter } from './routes/docs';
import { gradesRouter } from './routes/grades';
import { gradeScalesRouter } from './routes/gradeScales';
import { markQuestionsRouter } from './routes/markQuestions';
import { notificationsRouter } from './routes/notifications';
import { parentsRouter } from './routes/parents';
import { reportCardsRouter } from './routes/reportCards';
import { reportsRouter } from './routes/reports';
import { schoolRouter } from './routes/school';
import { signaturesRouter } from './routes/signatures';
import { studentsRouter } from './routes/students';
import { subjectsRouter } from './routes/subjects';
import { teachersRouter } from './routes/teachers';
import { usersRouter } from './routes/users';

/**
 * Build identity. Render/Railway/Vercel all expose the deployed commit via an
 * environment variable; surfacing it on /api/health makes a stale deploy
 * (the running build being older than the repo) immediately obvious.
 */
const BUILD_INFO = {
  version: process.env.npm_package_version ?? '1.0.0',
  commit:
    process.env.RENDER_GIT_COMMIT ??
    process.env.RAILWAY_GIT_COMMIT_SHA ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.SOURCE_COMMIT ??
    'unknown',
  builtAt: process.env.BUILD_TIME ?? 'unknown',
};

/** Every API namespace this build mounts — compare against /api/health to spot stale deploys. */
const MOUNTED_ROUTES = [
  'auth',
  'docs',
  'users',
  'students',
  'teachers',
  'parents',
  'subjects',
  'classes',
  'academic-years',
  'grade-scales',
  'grades',
  'analytics',
  'report-cards',
  'notifications',
  'reports',
  'signatures',
  'school',
  'admin',
  'announcements',
  'mark-questions',
];

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGINS, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  // Friendly root — visitors/health pings that hit "/" should not get a 404
  // (that "NOT_FOUND ... the deployed API is likely running an older build"
  // message is only correct for unrecognised /api/* paths, not the bare root).
  app.get('/', (_req, res) => {
    res.json({
      service: 'School Grading System API',
      status: 'ok',
      hint: 'This is the REST API root. The web client is served separately (Vercel). See /api/health for build info and /api/docs for the API reference.',
      apiRoot: '/api',
      health: '/api/health',
      docs: '/api/docs',
    });
  });

  app.use('/api', apiLimiter);
  app.get('/api/health', (_req, res) =>
    res.json({
      status: 'ok',
      service: 'school-grading-api',
      time: new Date().toISOString(),
      // Build identity — lets you tell at a glance whether the running instance
      // is the latest deploy or a stale one still serving an older build.
      version: BUILD_INFO.version,
      commit: BUILD_INFO.commit,
      builtAt: BUILD_INFO.builtAt,
      routes: MOUNTED_ROUTES,
    }),
  );

  // Friendly index for anyone who opens the API root in a browser.
  app.get('/api', (_req, res) => {
    res.json({
      service: ' School Grading System API',
      status: 'ok',
      hint: 'The web app runs on the Vite dev server (http://localhost:5173 in dev). This URL is the REST API — call it from the frontend or an API client.',
      health: '/api/health',
      documentation: 'docs/API.md',
      swaggerDocs: '/api/docs',
      openapiSpec: '/api/docs/openapi.json',
      endpoints: {
        auth: 'POST /api/auth/login · POST /api/auth/refresh · GET /api/auth/me',
        students: '/api/students',
        teachers: '/api/teachers',
        parents: '/api/parents',
        subjects: '/api/subjects',
        classes: '/api/classes',
        academicYears: '/api/academic-years',
        gradeScales: '/api/grade-scales',
        grades: '/api/grades',
        analytics: '/api/analytics',
        reportCards: '/api/report-cards',
        notifications: '/api/notifications',
        announcements: 'GET /api/announcements · POST /api/announcements/broadcast',
        markQuestions: '/api/mark-questions',
        signatures: '/api/signatures',
        school: '/api/school',
        users: '/api/users',
        reports: '/api/reports',
        admin: '/api/admin',
      },
    });
  });

  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/docs', docsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/teachers', teachersRouter);
  app.use('/api/parents', parentsRouter);
  app.use('/api/subjects', subjectsRouter);
  app.use('/api/classes', classesRouter);
  app.use('/api/academic-years', academicYearsRouter);
  app.use('/api/grade-scales', gradeScalesRouter);
  app.use('/api/grades', gradesRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/report-cards', reportCardsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/signatures', signaturesRouter);
  app.use('/api/school', schoolRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/announcements', announcementsRouter);
  app.use('/api/mark-questions', markQuestionsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
