<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class NuovaRichiestaSupporto implements ShouldBroadcastNow
{
    use Dispatchable;
    use InteractsWithSockets;
    use SerializesModels;

    public function __construct(
        public string $requestId,
        public ?string $peerId,
        public string $name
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
        return 'NuovaRichiestaSupporto';
    }

    /**
     * @return array{request_id: string, peer_id: ?string, name: string}
     */
    public function broadcastWith(): array
    {
        return [
            'request_id' => $this->requestId,
            'peer_id' => config('screen-assist.require_pin', false) ? null : $this->peerId,
            'name' => $this->name,
        ];
    }
}
