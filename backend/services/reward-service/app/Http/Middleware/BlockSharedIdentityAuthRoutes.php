<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class BlockSharedIdentityAuthRoutes
{
    public function handle(Request $request, Closure $next): Response
    {
        if (config('auth.shared_identity')) {
            return response()->json(['message' => 'Not Found'], 404);
        }

        return $next($request);
    }
}
