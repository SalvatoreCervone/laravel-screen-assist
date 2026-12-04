<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use SalvatoreCervone\ScreenAssist\Http\Controllers\StreamAssetController;
use SalvatoreCervone\ScreenAssist\Http\Controllers\StreamPageController;
use SalvatoreCervone\ScreenAssist\Http\Controllers\StreamSignalController;
use SalvatoreCervone\ScreenAssist\Http\Middleware\AuthorizeStreamAdmin;

$prefix = trim((string) config('screen-assist.route_prefix', 'supporto'), '/');
$userMiddleware = (array) config('screen-assist.middleware.user', ['web', 'auth']);
$adminMiddleware = array_merge(
    (array) config('screen-assist.middleware.admin', ['web', 'auth']),
    [AuthorizeStreamAdmin::class]
);
$apiUserMiddleware = (array) config('screen-assist.middleware.api_user', ['web', 'auth']);
$apiAdminMiddleware = array_merge(
    (array) config('screen-assist.middleware.api_admin', ['web', 'auth']),
    [AuthorizeStreamAdmin::class]
);

Route::prefix($prefix)->group(static function () use (
    $userMiddleware,
    $adminMiddleware,
    $apiUserMiddleware,
    $apiAdminMiddleware
): void {
    Route::get('/assets/{file}', [StreamAssetController::class, 'show'])
        ->where('file', '[A-Za-z0-9._-]+')
        ->name('screen-assist.asset');

    Route::get('/sessione', [StreamPageController::class, 'userSession'])
        ->middleware($userMiddleware)
        ->name('screen-assist.session');

    Route::get('/apristream/{code?}', [StreamPageController::class, 'adminViewer'])
        ->middleware($adminMiddleware)
        ->name('screen-assist.viewer');

    Route::post('/api/richiedi', [StreamSignalController::class, 'request'])
        ->middleware($apiUserMiddleware)
        ->name('screen-assist.api.request');

    Route::post('/api/prendi-in-carico', [StreamSignalController::class, 'accept'])
        ->middleware($apiAdminMiddleware)
        ->name('screen-assist.api.accept');

    Route::post('/api/annulla', [StreamSignalController::class, 'cancel'])
        ->middleware($apiUserMiddleware)
        ->name('screen-assist.api.cancel');
});
