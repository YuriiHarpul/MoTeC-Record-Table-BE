# Frontend Development Prompt for Racing Data App

**Goal:** Create a modern, responsive frontend using **React.js** for a racing simulator data analysis backend (NestJS).

## 1. Authentication & User

The app uses JWT authentication. The token should be included in the `Authorization` header as `Bearer <token>` for protected routes.

### **POST** `/auth/login`
- **Body:** `{ "email": "user@example.com", "password": "password" }`
- **Response:**
  ```json
  {
    "access_token": "eyJhbGciOiJIUz...",
    "user": {
      "email": "user@example.com",
      "nickname": "Racer1",
      "age": 25,
      "country": "UA",
      "_id": "..."
    }
  }
  ```

### **POST** `/auth/register`
- **Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "password",
    "nickname": "Racer1", // Optional
    "age": 25,            // Optional
    "country": "UA"       // Optional
  }
  ```
- **Response:** Returns the created user object.

### **GET** `/users/profile` (Protected)
- **Response:** Returns the current logged-in user's profile (excluding password).

---

## 2. Sessions (Racing Data)

This is the core functionality. Users upload Motec telemetry files (`.ld` and `.ldx`) and view analysis.

### **POST** `/sessions/upload` (Protected)
- **Content-Type:** `multipart/form-data`
- **FormData Fields:**
  - `file`: The `.ld` file (Required).
  - `ldx`: The `.ldx` file (Optional, but recommended for lap data).
  - `track`: Track name (String, Optional - validated against `/sessions/tracks`).
  - `vehicle`: Vehicle name (String, Optional - validated against `/sessions/cars`).
  - `simulator`: Simulator name (String, Optional - validated against `/sessions/autosims`).
- **Response:**
  ```json
  {
    "message": "Session uploaded and saved successfully",
    "sessionId": "675...",
    "session": { ...session object... }
  }
  ```

### **GET** `/sessions/recent` (Protected)
- **Query Params:**
  - `limit`: Number of sessions (default 20).
  - `track`: Filter by track name.
  - `vehicle`: Filter by vehicle name.
  - `simulator`: Filter by simulator.
  - `userId`: Filter by specific user ID.
- **Response:** Array of Session objects.

### **GET** `/sessions/best` (Protected)
- **Query Params:**
  - `track`: Track name (Required).
  - `vehicle`: Vehicle name.
  - `simulator`: Simulator.
- **Response:** Best session(s) matching the criteria.

### **GET** `/sessions/download/:id/:type` (Protected)
- **Params:**
  - `id`: Session ID.
  - `type`: `ld` or `ldx`.
- **Response:** File download stream.

---

## 3. Static Data (Dropdowns & Validation)

Use these endpoints to populate select inputs for uploading/filtering.

- **GET** `/sessions/cars`: Returns a structured JSON of cars (use `Object.values(carsData).flat()` if it's grouped by category).
- **GET** `/sessions/tracks`: Returns array of track objects.
- **GET** `/sessions/autosims`: Returns array of supported simulators.

---

## 4. Data Models (TypeScript Interfaces)

```typescript
interface User {
  _id: string;
  email: string;
  nickname?: string;
  age?: number;
  country?: string;
}

interface Lap {
  lap_num: number;
  time: number; // Seconds
}

interface Session {
  _id: string;
  user: string; // User ID
  track: string;
  vehicle: string;
  simulator: string;
  date: string; // ISO Date string
  totalLaps: number;
  fastestLapTime: number; // Seconds
  fastestLapNum: number;
  laps: Lap[];
  filenameLd: string;
  filenameLdx?: string;
}
```

## 5. Frontend Requirements

1.  **Tech Stack:** React, (Optional: TypeScript), a UI library (like Material UI, AntD, or Tailwind CSS).
2.  **Pages:**
    -   **Login/Register:** Forms for auth.
    -   **Dashboard:** List of "Recent Sessions" with filters (Track, Car).
    -   **Upload Modal/Page:** Form to drop files and select Track/Car/Sim metadata.
    -   **Session Details:** (Note: There isn't a direct `GET /sessions/:id` endpoint yet, but you can display details from the list or add the endpoint if needed).
3.  **UX Improvements:**
    -   Format lap times as `MM:SS.ms` (e.g., `1:45.302`).
    -   Show a simple graph or list of lap times for a session.
    -   Allow downloading the original files.
