<?php

namespace Tests\Unit;

use App\Services\FreshdeskApiService;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class FreshdeskApiBaseUrlTest extends TestCase
{
    public function test_explicit_base_url_is_used_for_uat_mock(): void
    {
        config([
            'freshdesk.domain' => 'real-account.freshdesk.com',
            'freshdesk.base_url' => 'http://freshdesk-mock:8080/',
            'freshdesk.api_key' => 'performance-key',
            'freshdesk.api_rate_limit.enabled' => false,
        ]);
        Http::fake([
            'http://freshdesk-mock:8080/api/v2/tickets/9000000000' => Http::response([
                'id' => 9000000000,
            ]),
        ]);

        $service = app(FreshdeskApiService::class);
        $ticket = $service->getTicket(9000000000);
        $updated = $service->updateTicket(9000000000, ['priority' => 4]);

        $this->assertSame(9000000000, $ticket['id']);
        $this->assertTrue($updated);
        Http::assertSent(fn ($request): bool =>
            $request->url() === 'http://freshdesk-mock:8080/api/v2/tickets/9000000000'
        );
    }

    public function test_domain_keeps_https_default_when_base_url_is_empty(): void
    {
        config([
            'freshdesk.domain' => 'account.freshdesk.com',
            'freshdesk.base_url' => null,
            'freshdesk.api_key' => 'production-key',
            'freshdesk.api_rate_limit.enabled' => false,
        ]);
        Http::fake([
            'https://account.freshdesk.com/api/v2/tickets/42' => Http::response(['id' => 42]),
        ]);

        $ticket = app(FreshdeskApiService::class)->getTicket(42);

        $this->assertSame(42, $ticket['id']);
        Http::assertSent(fn ($request): bool =>
            $request->url() === 'https://account.freshdesk.com/api/v2/tickets/42'
        );
    }
}
