# 3D Medical Drone Corridor Digital Twin (Enschede)

Course project for *3D Modelling for City Digital Twins (2026)* at ITC, University of Twente.

- **Name:** Surya Jamuna Rani Subramaniyan
- **Student number:** S3664414
- **Case study:** 3D medical drone corridor between the University of Twente and Medisch Spectrum Twente (MST), Enschede
- **Midterm plan:** [midterm/ANSWERS.md](midterm/ANSWERS.md)
- **Midterm exercises (Track A and B):** [midterm/EXERCISES.md](midterm/EXERCISES.md)

## Overview

This repository contains the planning documentation, architecture diagrams, and prototype implementation for a 3D urban digital twin that evaluates and simulates Beyond Visual Line of Sight (BVLOS) medical drone corridors between **University of Twente / Kennispark** and **Medisch Spectrum Twente (MST) Hospital** in Enschede, Netherlands.

The twin integrates 3D building geometry (3DBAG LoD2.2), terrain and tree canopy heights (AHN), land-use ground-risk proxies (PDOK BAG/BGT), and live multi-altitude weather forecasts (Open-Meteo) to compute obstacle-free, risk-aware 3D flight trajectories served via OGC API - Features (`pygeoapi`) and a `FastAPI` routing service into a `CesiumJS` 3D interface.

## Repository Structure

```text
.
├── midterm/
│   ├── ANSWERS.md        # Midterm project plan (WHAT and WHY)
│   ├── EXERCISES.md      # Midterm exercise results and reflections
│   ├── exercises/        # Exercise outputs and screenshots
│   └── figures/          # Architecture, workflow flowchart, and UI mockup
├── final/
│   ├── ANSWERS.md        # Final documentation and reflection (HOW)
│   ├── code/             # Backend processing, APIs, and CesiumJS frontend
│   ├── data/             # Lightweight sample data and data access README
│   ├── media/
│   │   ├── screenshots/
│   │   └── video/
│   └── models/           # Exported 3D models / tilesets (if applicable)
└── README.md
```

## Status

- [x] Midterm plan (`midterm/ANSWERS.md`) and diagrams (`midterm/figures/`)
- [x] Midterm exercises (`midterm/EXERCISES.md`)
- [ ] Final prototype implementation (`final/code/`)
- [ ] Final documentation and presentation (`final/ANSWERS.md`)
