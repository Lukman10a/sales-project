import { BriefService } from './brief.service';

describe('BriefService', () => {
  const insight = (n: number) => ({
    id: `i${n}`,
    type: 'restock',
    priority: 'high',
    title: `Title ${n}`,
    description: `Description ${n}`,
    impact: 'x',
    action: 'y',
    metrics: [],
  });
  const now = new Date('2026-12-18T09:00:00Z');
  let briefs: { find: jest.Mock; saveOnce: jest.Mock };
  let insights: { list: jest.Mock };
  let service: BriefService;

  beforeEach(() => {
    briefs = {
      find: jest.fn().mockResolvedValue(null),
      saveOnce: jest.fn((businessId: string, day: string, items: unknown[]) =>
        Promise.resolve({
          businessId,
          day,
          insights: items,
          createdAt: now,
        }),
      ),
    };
    insights = {
      list: jest.fn().mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map(insight)),
    };
    service = new BriefService(briefs as never, insights as never);
  });

  it("builds today's brief from the insights digest and stores it", async () => {
    const brief = await service.forToday('b1', now);
    expect(insights.list).toHaveBeenCalledWith(
      { businessId: 'b1' },
      { limit: 10 },
    );
    expect(briefs.saveOnce).toHaveBeenCalledWith(
      'b1',
      '2026-12-18',
      expect.any(Array),
    );
    expect(brief.day).toBe('2026-12-18');
    expect(brief.insights).toHaveLength(5);
    expect(brief.insights[0]).toEqual({
      id: 'i1',
      type: 'restock',
      priority: 'high',
      title: 'Title 1',
      description: 'Description 1',
    });
  });

  it('serves the stored brief for the rest of the day', async () => {
    briefs.find.mockResolvedValue({
      day: '2026-12-18',
      insights: [],
      createdAt: now,
    });
    await expect(service.forToday('b1', now)).resolves.toEqual({
      day: '2026-12-18',
      generatedAt: now,
      insights: [],
    });
    expect(insights.list).not.toHaveBeenCalled();
    expect(briefs.saveOnce).not.toHaveBeenCalled();
  });
});
