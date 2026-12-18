import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TransactionalRepository } from '../common/transactions/transactions';
import { TeamMember } from '../entities/team-member.entity';

/** Joins the surrounding unit of work, like the other auth repositories. */
@Injectable()
export class TeamMemberRepository extends TransactionalRepository<TeamMember> {
  constructor(@InjectDataSource() dataSource: DataSource) {
    super(TeamMember, dataSource.createEntityManager());
  }

  findByBusinessAndUser(
    businessId: string,
    userId: string,
  ): Promise<TeamMember | null> {
    return this.findOne({ where: { businessId, userId } });
  }
}
