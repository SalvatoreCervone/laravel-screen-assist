<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class RichiestaPresaInCarico implements ShouldBroadcastNow
{
    use Dispatchable;
    use InteractsWithSockets;
    use SerializesModels;

    public function __construct(
        public ?string $requestId = null,
        public ?string $peerId = null
    ) {
    }

    public function broadcastOn(): Channel
    {
        $channel = (string) config('screen-assist.broadcast.channel', 'assistenza-global');

        return config('screen-assist.broadcast.private_channel', false)
            ? new PrivateChannel($channel)
            : new Channel($channel);
    }

    public function broadcastAs(): string
    {
        return 'RichiestaPresaInCarico';
    }

    /**
     * @return array{request_id: ?string, peer_id: ?string}
     */
    public function broadcastWith(): array
    {
        return [
            'request_id' => $this->requestId,
            'peer_id' => $this->peerId,
        ];
    }
}
