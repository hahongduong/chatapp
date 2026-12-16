package com.chatapp.repository;

import com.chatapp.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByUsernameIgnoreCaseOrEmailIgnoreCase(String username, String email);

    boolean existsByUsernameIgnoreCase(String username);

    boolean existsByEmailIgnoreCase(String email);

    List<User> findByIdIn(Collection<Long> ids);

    @Query("select u from User u where u.id <> :currentId and (lower(u.username) like lower(concat('%', :keyword, '%')) escape '!' " +
            "or lower(u.email) = lower(:exact) or lower(u.displayName) like lower(concat('%', :keyword, '%')) escape '!') order by u.displayName")
    Page<User> search(@Param("currentId") Long currentId, @Param("keyword") String escapedKeyword,
                      @Param("exact") String exact, Pageable pageable);
}
