# VT Kindergarten School — Laravel + MySQL Backend

Complete Laravel 11/12 + Sanctum + MySQL backend matching every `/api/v1` endpoint used by the React frontend across **Principal**, **Teacher**, and **Parent** portals.

## Setup Steps (Local MySQL)

1. Create a fresh Laravel project and copy these files over (`app/`, `config/`, `database/`, `routes/`, `.env.example`):
   ```bash
   composer create-project laravel/laravel vt-kindergarten-api
   cd vt-kindergarten-api
   composer require laravel/sanctum
   php artisan install:api
   ```
2. Copy `.env.example` to `.env`, configure your MySQL credentials (`DB_DATABASE=vt_kindergarten`, `DB_USERNAME`, `DB_PASSWORD`), and generate your app key:
   ```bash
   php artisan key:generate
   ```
3. Run migrations, seed sample VT Kindergarten records, and link public storage:
   ```bash
   php artisan migrate --seed
   php artisan storage:link
   ```
4. Register the `'role'` middleware alias in `bootstrap/app.php`:
   ```php
   ->withMiddleware(function (Middleware $middleware) {
       $middleware->alias([
           'role' => \App\Http\Middleware\EnsureUserRole::class,
       ]);
   })
   ```
5. Start the Laravel server:
   ```bash
   php artisan serve --port=8000
   ```
6. In the frontend `.env` (or Login page **Server Endpoint** button), set `VITE_API_BASE_URL` to `http://localhost:8000/api/v1` (or your HTTPS tunnel/domain URL).

## Seeded Accounts
- **Principal (`admin`)**: `principal@vtkg.edu` / `password123`
- **Teacher (`teacher`)**: `teacher@vtkg.edu` / `password123`
- **Parent (`parent`)**: `parent@vtkg.edu` / `password123`
