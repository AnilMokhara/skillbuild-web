# SkillBuild

An AI-powered study platform for **Computer Science and related students (primarily B.Tech)** — bringing together structured study notes, practice quizzes, timed mock tests, guided tutoring, spoken English communication practice, progress tracking, and career preparation in one place.

**[Live App](https://skillbuild-web.vercel.app)** · **[Download Android App (APK)](https://skillbuild-web.vercel.app/skillbuild.apk)** · **[Backend API](https://skillbuild-api.onrender.com)** · **[API Repository](https://github.com/AnilMokhara/skillbuild-api)**

---

## Overview

**SkillBuild** is the frontend web application for a unified CS and B.Tech learning companion. It is designed to support students across Computer Science and allied fields with core academic subjects, lab preparation, coding practice, aptitude, communication skills, and career readiness — built to expand smoothly as more subjects, curricula, and resources are added.

The frontend runs on **Next.js App Router** (deployed on Vercel), integrates **Supabase Auth** for authentication, and connects to the Python-based [`skillbuild-api`](https://github.com/AnilMokhara/skillbuild-api) backend hosted on Render.

### Architecture

```text
Browser / Android App (Next.js App Router UI on Vercel + Capacitor Wrapper)
   ├── Authentication ──► Supabase Auth (Email/Password, Google OAuth, OTP Reset)
   └── API Requests   ──► skillbuild-api (Python API on Render)
