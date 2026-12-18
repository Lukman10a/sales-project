import { BriefRepository } from './brief.repository';
import { AssistantBrief } from '../../entities/assistant-brief.entity';

describe('BriefRepository', () => {
  const stored = { id: 'br1', businessId: 'b1', day: '2026-12-18' };
  let findOne: jest.Mock;
  let qb: Record<string, jest.Mock>;
  let repo: BriefRepository;

  beforeEach(() => {
    findOne = jest.fn().mockResolvedValue(stored);
    qb = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue(undefined),
    };
    repo = new BriefRepository({
      getRepository: () => ({ findOne }),
      createQueryBuilder: () => qb,
    } as never);
  });

  it('finds the brief of one business and day', async () => {
    await expect(repo.find('b1', '2026-12-18')).resolves.toBe(stored);
    expect(findOne).toHaveBeenCalledWith({
      where: { businessId: 'b1', day: '2026-12-18' },
    });
  });

  it('inserts once, ignoring a racing duplicate, and returns what is stored', async () => {
    await expect(repo.saveOnce('b1', '2026-12-18', [])).resolves.toBe(stored);
    expect(qb.into).toHaveBeenCalledWith(AssistantBrief);
    expect(qb.values).toHaveBeenCalledWith({
      businessId: 'b1',
      day: '2026-12-18',
      insights: [],
    });
    expect(qb.orIgnore).toHaveBeenCalled();
  });
});
