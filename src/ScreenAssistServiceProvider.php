<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist;

use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class ScreenAssistServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(
            __DIR__ . '/../config/screen-assist.php',
            'screen-assist'
        );
    }

    public function boot(): void
    {
        $this->loadRoutesFrom(__DIR__ . '/../routes/screen-assist.php');
        $this->loadViewsFrom(__DIR__ . '/../resources/views', 'screen-assist');

        $this->registerBroadcastChannel();
        $this->registerBladeDirectives();
        $this->registerPublishables();
    }

    protected function registerBroadcastChannel(): void
    {
        if (! config('screen-assist.broadcast.private_channel', false)) {
            return;
        }

        $channel = trim((string) config('screen-assist.broadcast.channel', 'assistenza-global'));
        if ($channel === '') {
            return;
        }

        Broadcast::channel($channel, static function ($user): bool {
            if ($user === null) {
                return false;
            }

            $gate = config('screen-assist.admin_gate');
            if (is_string($gate) && trim($gate) !== '') {
                return Gate::forUser($user)->allows(trim($gate));
            }

            return true;
        });
    }

    protected function registerBladeDirectives(): void
    {
        Blade::directive('screenAssistScripts', static function (): string {
            return "<?php echo view('screen-assist::components.scripts', ['streamConfig' => \\SalvatoreCervone\\ScreenAssist\\Support\\StreamConfigBuilder::build(request())])->render(); ?>";
        });

        Blade::directive('screenAssistButton', static function (): string {
            return "<?php if (\\SalvatoreCervone\\ScreenAssist\\Support\\StreamConfigBuilder::canAccessUser(auth()->user())) { echo '<screen-assist-button></screen-assist-button>'; } ?>";
        });

        Blade::directive('screenAssistAdmin', static function (): string {
            return "<?php if (\\SalvatoreCervone\\ScreenAssist\\Support\\StreamConfigBuilder::canAccessAdmin(auth()->user())) { echo '<screen-assist-admin></screen-assist-admin>'; } ?>";
        });
    }

    protected function registerPublishables(): void
    {
        if (! $this->app->runningInConsole()) {
            return;
        }

        $this->publishes([
            __DIR__ . '/../config/screen-assist.php' => config_path('screen-assist.php'),
        ], 'screen-assist-config');

        $this->publishes([
            __DIR__ . '/../resources/views' => resource_path('views/vendor/screen-assist'),
        ], 'screen-assist-views');

        $this->publishes([
            __DIR__ . '/../resources/assets' => public_path('vendor/screen-assist'),
        ], 'screen-assist-assets');

        $this->publishes([
            __DIR__ . '/../docker' => base_path('docker/screen-assist'),
        ], 'screen-assist-docker');
    }
}
