package com.harborpine.dil.data

import com.harborpine.dil.error.ApiException
import com.harborpine.dil.model.ChangeRoleRequest
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.PermissionDto
import com.harborpine.dil.model.RoleChangeDto
import com.harborpine.dil.model.RoleDto
import com.harborpine.dil.model.UserDetailDto
import com.harborpine.dil.model.UserDto
import com.harborpine.dil.model.UserRole
import com.harborpine.dil.model.UserRow
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional

/** Sign-in accounts, roles and the role-change audit trail (shop.users, shop.user_role_changes). */
@Repository
class UserRepository(private val db: JdbcClient) {

    companion object {
        private const val USER_SELECT = """
            SELECT u.user_id, u.email, u.display_name, u.role::text AS role, u.customer_id, u.employee_id, u.is_active,
                   u.created_at, u.role_updated_at, e.role::text AS employee_role, l.name AS store_name
            FROM users u
            LEFT JOIN employees e ON e.employee_id = u.employee_id
            LEFT JOIN locations l ON l.location_id = e.location_id
        """
    }

    fun getUser(userId: Int): UserDto =
        db.one<UserRow>("$USER_SELECT WHERE u.user_id = :id", mapOf("id" to userId))?.let(UserDto::from)
            ?: throw ApiException.notFound("User $userId not found.")

    fun findByEmail(email: String): UserDto? =
        db.one<UserRow>("$USER_SELECT WHERE lower(u.email) = lower(:email)", mapOf("email" to email.trim()))?.let(UserDto::from)

    /**
     * Demo sign-in: the account for this email (no password). A customer or employee who has no
     * account yet gets one with the matching role, so sign-in keeps working for records added later.
     */
    @Transactional
    fun signIn(email: String): UserDto {
        val user = findByEmail(email) ?: createFromPeople(email) ?: throw ApiException.notFound("No account exists for that email address.")
        if (!user.isActive) throw ApiException.badRequest("This account is disabled.")
        return user
    }

    private fun createFromPeople(email: String): UserDto? {
        val params = mapOf("email" to email.trim())
        val created = db.exec(
            """
            INSERT INTO users (email, display_name, role, customer_id)
            SELECT c.email, c.first_name || ' ' || c.last_name, 'CUSTOMER', c.customer_id FROM customers c WHERE lower(c.email) = lower(:email)
            ON CONFLICT DO NOTHING
            """,
            params,
        ) + db.exec(
            """
            INSERT INTO users (email, display_name, role, employee_id, is_active)
            SELECT e.email, e.first_name || ' ' || e.last_name, 'EMPLOYEE', e.employee_id, e.is_active FROM employees e WHERE lower(e.email) = lower(:email)
            ON CONFLICT DO NOTHING
            """,
            params,
        )
        return if (created > 0) findByEmail(email) else null
    }

    fun listUsers(role: UserRole?, search: String?, page: Int, pageSize: Int): PagedResult<UserDto> {
        val where = buildList {
            if (role != null) add("u.role = CAST(:role AS user_role)")
            if (!search.isNullOrBlank()) add("(u.email ILIKE :search OR u.display_name ILIKE :search)")
        }.joinToString(" AND ").ifEmpty { "TRUE" }
        val params = mapOf(
            "role" to role?.name,
            "search" to search?.trim()?.let { "%${it.replace("%", "\\%").replace("_", "\\_")}%" },
            "limit" to pageSize,
            "offset" to (page - 1) * pageSize,
        )
        val total = db.one<Long>("SELECT count(*) FROM users u WHERE $where", params) ?: 0
        val rows = db.list<UserRow>(
            // Admins first, then employees, then customers; newest role change first within a role.
            "$USER_SELECT WHERE $where ORDER BY u.role DESC, u.role_updated_at DESC, u.user_id LIMIT :limit OFFSET :offset",
            params,
        )
        return PagedResult(rows.map(UserDto::from), page, pageSize, total)
    }

    fun getUserDetail(userId: Int): UserDetailDto = UserDetailDto(getUser(userId), roleHistory(userId))

    fun roleHistory(userId: Int): List<RoleChangeDto> = db.list(
        """
        SELECT change_id, old_role::text AS old_role, new_role::text AS new_role, changed_by, reason, changed_at
        FROM user_role_changes WHERE user_id = :id ORDER BY changed_at DESC, change_id DESC
        """,
        mapOf("id" to userId),
    )

    fun roles(): List<RoleDto> {
        val counts = db.sql("SELECT role::text AS role, count(*) AS n FROM users WHERE is_active GROUP BY role")
            .query { rs, _ -> rs.getString("role") to rs.getLong("n") }.list().toMap()
        return UserRole.entries.map { role ->
            RoleDto(role, role.description, role.permissions.map { PermissionDto(it.key, it.description) }, counts[role.name] ?: 0)
        }
    }

    /** Elevates or lowers a user's role and records who did it and why. The last active admin can't be demoted. */
    @Transactional
    fun changeRole(userId: Int, request: ChangeRoleRequest): UserDetailDto {
        val changedBy = request.changedBy.trim()
        if (changedBy.isEmpty()) throw ApiException.badRequest("changedBy is required: who is making this change?")
        // Lock the row so two concurrent changes can't both pass the last-admin check.
        val current = db.one<String>("SELECT role::text FROM users WHERE user_id = :id FOR UPDATE", mapOf("id" to userId))
            ?.let(UserRole::valueOf) ?: throw ApiException.notFound("User $userId not found.")
        if (current == request.role) return getUserDetail(userId)

        if (current == UserRole.ADMIN) {
            val otherAdmins = db.one<Long>(
                "SELECT count(*) FROM users WHERE role = 'ADMIN' AND is_active AND user_id <> :id",
                mapOf("id" to userId),
            ) ?: 0
            if (otherAdmins == 0L) throw ApiException.conflict("This is the last active admin. Make someone else an admin first.")
        }

        db.exec(
            "UPDATE users SET role = CAST(:role AS user_role), role_updated_at = now() WHERE user_id = :id",
            mapOf("role" to request.role.name, "id" to userId),
        )
        db.exec(
            """
            INSERT INTO user_role_changes (user_id, old_role, new_role, changed_by, reason)
            VALUES (:id, CAST(:old AS user_role), CAST(:new AS user_role), :changedBy, :reason)
            """,
            mapOf(
                "id" to userId,
                "old" to current.name,
                "new" to request.role.name,
                "changedBy" to changedBy.take(200),
                "reason" to request.reason?.trim()?.take(300)?.ifEmpty { null },
            ),
        )
        return getUserDetail(userId)
    }
}
