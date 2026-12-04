<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\Response;

class AuthorizeStreamAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $gate = config('screen-assist.admin_gate');

        if (is_string($gate) && $gate !== '') {
            if (! Gate::forUser($request->user())->allows($gate)) {
                abort(403, 'Accesso non autorizzato alla console di supporto.');
            }
        }

        return $next($request);
    }
}
