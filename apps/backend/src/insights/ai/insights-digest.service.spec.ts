import { JobRegistry } from '../../jobs/job-registry';
import { InsightsDigestService } from './insights-digest.service';
import { InsightsService } from '../insights.service';
import { NotificationsRepository } from '../../notifications/notifications.repository';
import { NotificationsService } from '../../notifications/notifications.service';

describe('InsightsDigestService', () => {
  let service: InsightsDigestService;
  let insightsService: { list: jest.Mock };
  let notificationsRepository: {
    findAiInsightRecipients: jest.Mock;
    findAllBusinessIds: jest.Mock;
  };
  let notificationsService: { create: jest.Mock };
  let briefs: { forToday: jest.Mock };

  beforeEach(() => {
    insightsService = { list: jest.fn() };
    notificationsRepository = {
      findAiInsightRecipients: jest.fn(),
      findAllBusinessIds: jest.fn().mockResolvedValue(['b1']),
    };
    notificationsService = { create: jest.fn().mockResolvedValue({}) };
    briefs = { forToday: jest.fn().mockResolvedValue({}) };

    service = new InsightsDigestService(
      insightsService as unknown as InsightsService,
      notificationsRepository as unknown as NotificationsRepository,
      notificationsService as unknown as NotificationsService,
      new JobRegistry(),
      briefs as never,
    );
  });

  it('registers as a daily digest job, scheduled once', async () => {
    const jobs = new JobRegistry();
    const s = new InsightsDigestService(
      insightsService as unknown as InsightsService,
      notificationsRepository as unknown as NotificationsRepository,
      notificationsService as unknown as NotificationsService,
      jobs,
      briefs as never,
    );
    s.onModuleInit();
    const run = jest.spyOn(s, 'handleDigest').mockResolvedValue();

    expect(jobs.schedules()).toEqual([
      { queue: 'digest', name: 'ai-digest', pattern: '0 7 * * *' },
    ]);
    await jobs.run('digest', 'ai-digest', {});
    expect(run).toHaveBeenCalled();
  });

  it('creates ai digest notification for opted-in owner/managers when high/medium insights exist', async () => {
    insightsService.list.mockResolvedValue([
      {
        id: 'restock:p1',
        type: 'restock',
        priority: 'high',
        title: 'Restock Widget',
        description: 'Widget low',
        impact: '',
        action: '',
        metrics: [],
      },
    ]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue(['u1']);

    await service.handleDigest();

    expect(notificationsService.create).toHaveBeenCalledWith({
      businessId: 'b1',
      userId: 'u1',
      type: 'ai',
      title: 'Restock Widget',
      message: expect.stringContaining('Widget low') as string,
      metadata: { insightId: 'restock:p1', actionType: 'manage' },
    });
  });

  it('does not create notification when no high/medium insights', async () => {
    insightsService.list.mockResolvedValue([
      {
        id: 'warning:p1',
        type: 'warning',
        priority: 'low',
        title: 'Slow',
        description: 'Slow mover',
        impact: '',
        action: '',
        metrics: [],
      },
    ]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue(['u1']);

    await service.handleDigest();

    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  it('does not notify when no opted-in recipients', async () => {
    insightsService.list.mockResolvedValue([
      {
        id: 'restock:p1',
        type: 'restock',
        priority: 'high',
        title: 'Restock',
        description: 'Desc',
        impact: '',
        action: '',
        metrics: [],
      },
    ]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue([]);

    await service.handleDigest();

    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  it('respects aiInsights preference (repository filters)', async () => {
    insightsService.list.mockResolvedValue([
      {
        id: 'restock:p1',
        type: 'restock',
        priority: 'high',
        title: 'T',
        description: 'D',
        impact: '',
        action: '',
        metrics: [],
      },
    ]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue(['u1']);

    await service.handleDigest();

    expect(notificationsService.create).toHaveBeenCalledTimes(1);
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1' }),
    );
  });

  it('creates digest per business', async () => {
    notificationsRepository.findAllBusinessIds.mockResolvedValue(['b1', 'b2']);
    insightsService.list
      .mockResolvedValueOnce([
        {
          id: 'restock:p1',
          type: 'restock',
          priority: 'high',
          title: 'T1',
          description: 'D1',
          impact: '',
          action: '',
          metrics: [],
        },
      ])
      .mockResolvedValueOnce([]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue(['u1']);

    await service.handleDigest();

    expect(notificationsService.create).toHaveBeenCalledTimes(1);
    expect(insightsService.list).toHaveBeenCalledWith(
      { businessId: 'b1' },
      expect.anything(),
    );
    expect(insightsService.list).toHaveBeenCalledWith(
      { businessId: 'b2' },
      expect.anything(),
    );
  });

  it("stores each business's daily brief, even when there is nothing to notify", async () => {
    insightsService.list.mockResolvedValue([]);
    await service.handleDigest();
    expect(briefs.forToday).toHaveBeenCalledWith('b1');
    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  it('keeps notifying when a brief cannot be stored', async () => {
    briefs.forToday.mockRejectedValue(new Error('db down'));
    insightsService.list.mockResolvedValue([
      {
        id: 'restock:p1',
        type: 'restock',
        priority: 'high',
        title: 'Restock Widget',
        description: 'Widget low',
        impact: '',
        action: '',
        metrics: [],
      },
    ]);
    notificationsRepository.findAiInsightRecipients.mockResolvedValue(['u1']);
    await service.handleDigest();
    expect(notificationsService.create).toHaveBeenCalled();
  });
});
