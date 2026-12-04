<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Tests;

use Illuminate\Foundation\Auth\User;
use SalvatoreCervone\ScreenAssist\ScreenAssistServiceProvider;
use Orchestra\Testbench\TestCase as Orchestra;

abstract class TestCase extends Orchestra
{
    /**
     * Registra il Service Provider del pacchetto.
     *
     * @param  \Illuminate\Foundation\Application  $app
     * @return array<int, class-string>
     */
    protected function getPackageProviders($app): array
    {
        return [
            ScreenAssistServiceProvider::class,
        ];
    }

    /**
     * Configura l'ambiente di test di base.
     *
     * @param  \Illuminate\Foundation\Application  $app
     */
    protected function defineEnvironment($app): void
    {
        $app['config']->set('app.key', 'base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
        $app['config']->set('broadcasting.default', 'log');
    }

    /**
     * Crea un utente autenticato in memoria per testare le rotte protette da `auth`.
     */
    protected function makeTestUser(string $name = 'Operatore Test', string $email = 'operatore@example.test'): User
    {
        $user = new class extends User {
            protected $guarded = [];
        };

        $user->id = 1;
        $user->name = $name;
        $user->email = $email;

        return $user;
    }
}
