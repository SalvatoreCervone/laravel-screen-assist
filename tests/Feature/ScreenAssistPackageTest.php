<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Tests\Feature;

use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use SalvatoreCervone\ScreenAssist\Events\NuovaRichiestaSupporto;
use SalvatoreCervone\ScreenAssist\Events\RichiestaAnnullata;
use SalvatoreCervone\ScreenAssist\Events\RichiestaPresaInCarico;
use SalvatoreCervone\ScreenAssist\Support\StreamConfigBuilder;
use SalvatoreCervone\ScreenAssist\Tests\TestCase;

class ScreenAssistPackageTest extends TestCase
{
    public function test_config_defaults_and_env_based_peerjs_resolution(): void
    {
        $this->assertSame('supporto', config('screen-assist.route_prefix'));
        $this->assertFalse(config('screen-assist.require_pin'));
        $this->assertNull(config('screen-assist.peerjs.port'));
        $this->assertNull(config('screen-assist.peerjs.secure'));
        $this->assertSame('/myapp', config('screen-assist.peerjs.path'));
        $this->assertSame('peerjs', config('screen-assist.peerjs.key'));
        $this->assertSame(['web', 'auth'], config('screen-assist.middleware.user'));
        $this->assertSame(['web', 'auth'], config('screen-assist.middleware.api_user'));

        // 1. Sviluppo locale HTTP: deduce automaticamente localhost:9000 e secure=false
        config()->set('app.url', 'http://localhost:8000');
        config()->set('screen-assist.peerjs.host', null);
        config()->set('screen-assist.peerjs.port', null);
        config()->set('screen-assist.peerjs.secure', null);

        $localBuilt = StreamConfigBuilder::build(request());
        $this->assertSame('localhost', $localBuilt['peerjs']['host']);
        $this->assertSame(9000, $localBuilt['peerjs']['port']);
        $this->assertFalse($localBuilt['peerjs']['secure']);

        // 2. Produzione HTTPS: deduce automaticamente dominio da APP_URL, porta 8443 e secure=true
        config()->set('app.url', 'https://portale.azienda.it');
        $prodBuilt = StreamConfigBuilder::build(request());
        $this->assertSame('portale.azienda.it', $prodBuilt['peerjs']['host']);
        $this->assertSame(8443, $prodBuilt['peerjs']['port']);
        $this->assertTrue($prodBuilt['peerjs']['secure']);

        // 3. Variabili .env esplicite (es. reverse proxy su porta 443): hanno sempre priorità
        config()->set('screen-assist.peerjs.host', 'peer.azienda.it');
        config()->set('screen-assist.peerjs.port', 443);
        config()->set('screen-assist.peerjs.secure', true);

        $explicitBuilt = StreamConfigBuilder::build(request());
        $this->assertSame('peer.azienda.it', $explicitBuilt['peerjs']['host']);
        $this->assertSame(443, $explicitBuilt['peerjs']['port']);
        $this->assertTrue($explicitBuilt['peerjs']['secure']);
    }

    public function test_nuova_richiesta_supporto_respects_require_pin_setting(): void
    {
        $user = $this->makeTestUser('Mario Rossi');

        // Modalità default: require_pin = false -> peer_id incluso nel broadcast
        Event::fake([NuovaRichiestaSupporto::class]);
        config()->set('screen-assist.require_pin', false);

        $this->actingAs($user)->postJson('/supporto/api/richiedi', [
            'request_id' => 'req-public-001',
            'peer_id' => '123456789',
            'name' => 'Mario Rossi',
        ])->assertSuccessful();

        Event::assertDispatched(NuovaRichiestaSupporto::class, function (NuovaRichiestaSupporto $event): bool {
            $payload = $event->broadcastWith();

            return ($payload['peer_id'] ?? null) === '123456789';
        });

        // Modalità AnyDesk: require_pin = true -> peer_id oscurato a null
        Event::fake([NuovaRichiestaSupporto::class]);
        config()->set('screen-assist.require_pin', true);

        $this->actingAs($user)->postJson('/supporto/api/richiedi', [
            'request_id' => 'req-pin-002',
            'peer_id' => '987654321',
            'name' => 'Luigi Verdi',
        ])->assertSuccessful();

        Event::assertDispatched(NuovaRichiestaSupporto::class, function (NuovaRichiestaSupporto $event): bool {
            $payload = $event->broadcastWith();

            return array_key_exists('peer_id', $payload) && $payload['peer_id'] === null;
        });
    }

    public function test_richiedi_endpoint_dispatches_nuova_richiesta_supporto(): void
    {
        Event::fake([NuovaRichiestaSupporto::class]);
        $user = $this->makeTestUser('Anna Bianchi');

        $response = $this->actingAs($user)->postJson('/supporto/api/richiedi', [
            'request_id' => 'req-abc-123',
            'peer_id' => '111222333',
            'name' => 'Anna Bianchi',
        ]);

        $response->assertSuccessful();

        Event::assertDispatched(NuovaRichiestaSupporto::class, function (NuovaRichiestaSupporto $event): bool {
            $payload = $event->broadcastWith();

            return ($payload['request_id'] ?? null) === 'req-abc-123'
                && ($payload['name'] ?? null) === 'Anna Bianchi';
        });
    }

    public function test_prendi_in_carico_endpoint_dispatches_richiesta_presa_in_carico(): void
    {
        Event::fake([RichiestaPresaInCarico::class]);

        $admin = $this->makeTestUser('Operatore Helpdesk');

        $response = $this->actingAs($admin)->postJson('/supporto/api/prendi-in-carico', [
            'request_id' => 'req-abc-123',
            'peer_id' => '111222333',
        ]);

        $response->assertSuccessful();

        Event::assertDispatched(RichiestaPresaInCarico::class, function (RichiestaPresaInCarico $event): bool {
            $payload = $event->broadcastWith();

            return ($payload['request_id'] ?? null) === 'req-abc-123';
        });
    }

    public function test_annulla_endpoint_dispatches_richiesta_annullata_with_json_and_text_plain_beacon(): void
    {
        Event::fake([RichiestaAnnullata::class]);
        $user = $this->makeTestUser('Utente Annulla');

        // 1. Richiesta JSON standard
        $this->actingAs($user)->postJson('/supporto/api/annulla', [
            'request_id' => 'req-cancel-json',
            'peer_id' => '222333444',
        ])->assertSuccessful();

        Event::assertDispatched(RichiestaAnnullata::class, function (RichiestaAnnullata $event): bool {
            $payload = $event->broadcastWith();

            return ($payload['request_id'] ?? null) === 'req-cancel-json';
        });

        // 2. Richiesta raw text/plain (stile navigator.sendBeacon)
        Event::fake([RichiestaAnnullata::class]);

        $rawPayload = json_encode([
            'request_id' => 'req-cancel-beacon',
            'peer_id' => '555666777',
        ], JSON_THROW_ON_ERROR);

        $response = $this->actingAs($user)->call(
            'POST',
            '/supporto/api/annulla',
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'text/plain;charset=UTF-8'],
            $rawPayload
        );

        $response->assertSuccessful();

        Event::assertDispatched(RichiestaAnnullata::class, function (RichiestaAnnullata $event): bool {
            $payload = $event->broadcastWith();

            return ($payload['request_id'] ?? null) === 'req-cancel-beacon';
        });
    }

    public function test_sessione_page_returns_200_and_contains_config_and_mount_point(): void
    {
        $user = $this->makeTestUser('Utente Sessione');

        $response = $this->actingAs($user)->get('/supporto/sessione');

        $response->assertOk();
        $response->assertSee('window.ScreenAssistConfig', false);
        $response->assertSee('screen-assist-session-app', false);
    }

    public function test_apristream_page_returns_200_when_authenticated_and_passes_initial_code(): void
    {
        $admin = $this->makeTestUser('Operatore Stream');

        $response = $this->actingAs($admin)->get('/supporto/apristream/123456789');

        $response->assertOk();
        $response->assertSee('initialCode', false);
        $response->assertSee('123456789', false);
    }

    public function test_assets_endpoint_blocks_path_traversal(): void
    {
        $this->get('/supporto/assets/../../composer.json')->assertNotFound();
        $this->get('/supporto/assets/..%2F..%2Fcomposer.json')->assertNotFound();
    }

    public function test_blade_directives_compile_and_respect_auth_and_admin_gate(): void
    {
        $scripts = Blade::compileString('@screenAssistScripts');
        $button = Blade::compileString('@screenAssistButton');
        $admin = Blade::compileString('@screenAssistAdmin');

        $this->assertNotSame('@screenAssistScripts', $scripts);
        $this->assertNotEmpty(trim($scripts));

        $this->assertNotSame('@screenAssistButton', $button);
        $this->assertStringContainsString('<screen-assist-button', $button);

        $this->assertNotSame('@screenAssistAdmin', $admin);
        $this->assertStringContainsString('<screen-assist-admin', $admin);

        // Utente ospite non autenticato: non vede né bottone né pannello admin
        $this->assertSame('', trim(Blade::render('@screenAssistButton')));
        $this->assertSame('', trim(Blade::render('@screenAssistAdmin')));

        // Con admin_gate configurato: utente normale vede solo @screenAssistButton, admin vede entrambi
        config()->set('screen-assist.admin_gate', 'screen-assist-admin');
        Gate::define('screen-assist-admin', fn ($user): bool => $user->email === 'admin@example.com');

        $regularUser = $this->makeTestUser('Utente Normale', 'user@example.com');
        $this->actingAs($regularUser);
        $this->assertStringContainsString('<screen-assist-button></screen-assist-button>', Blade::render('@screenAssistButton'));
        $this->assertSame('', trim(Blade::render('@screenAssistAdmin')));

        $adminUser = $this->makeTestUser('Admin Helpdesk', 'admin@example.com');
        $this->actingAs($adminUser);
        $this->assertStringContainsString('<screen-assist-admin></screen-assist-admin>', Blade::render('@screenAssistAdmin'));
    }

    public function test_assets_endpoint_serves_all_compiled_dist_bundles_with_etag(): void
    {
        $expected = [
            'peerjs.min.js' => 'application/javascript',
            'widgets.js' => 'application/javascript',
            'sessione-utente.js' => 'application/javascript',
            'sessione-utente.css' => 'text/css',
            'apri-stream.js' => 'application/javascript',
            'apri-stream.css' => 'text/css',
        ];

        foreach ($expected as $file => $mime) {
            $response = $this->get('/supporto/assets/' . $file);
            $response->assertOk();
            $this->assertStringContainsString($mime, (string) $response->headers->get('Content-Type'));
            $etag = (string) $response->headers->get('ETag');
            $this->assertNotEmpty($etag);

            $cached = $this->withHeaders(['If-None-Match' => $etag])->get('/supporto/assets/' . $file);
            $cached->assertStatus(304);
        }
    }

    public function test_admin_gate_enforces_authorization_when_configured(): void
    {
        config()->set('screen-assist.admin_gate', 'screen-assist-admin');

        Gate::define('screen-assist-admin', fn ($user): bool => $user->email === 'admin@example.com');

        $regularUser = $this->makeTestUser('Utente Normale', 'user@example.com');
        $adminUser = $this->makeTestUser('Admin', 'admin@example.com');

        $this->actingAs($regularUser)->get('/supporto/apristream')->assertForbidden();
        $this->actingAs($regularUser)->postJson('/supporto/api/prendi-in-carico', [
            'request_id' => 'req-forbidden',
        ])->assertForbidden();

        $this->actingAs($adminUser)->get('/supporto/apristream')->assertOk();
    }
}
